// The reader's typed working (Hints › Check my working): one line for each step, each ordinary
// text with maths between dollar signs. Pure: the editor that produces the lines is composer.js.
export const MAX_WORKING_LINES = 40;
export const MAX_WORKING_CHARS = 6000;

// Lines as typed -> the lines worth sending: trimmed, empty ones dropped, and no more than the limits allow.
export const cleanWorking = (lines) => takeWorking(lines).out;
// used: how many of the lines as typed that took.
function takeWorking(lines) {
  const out = [];
  let chars = 0;
  let used = 0;
  for (const raw of lines || []) {
    const line = tidyMaths(String(raw ?? "").replace(/\s+/g, " ").trim());
    if (line && (out.length >= MAX_WORKING_LINES || chars + line.length > MAX_WORKING_CHARS)) break;
    used++;
    if (!line) continue;
    out.push(line);
    chars += line.length;
  }
  return { out, used };
}
// How many characters of the typed text are sent, up to the start of the first line that is not.
export function sentLength(text) {
  const lines = String(text ?? "").split("\n");
  return Math.min(text.length, lines.slice(0, takeWorking(lines).used).reduce((n, l) => n + l.length + 1, 0));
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
// "Suppose $\pi \cdot R = c$, then ..." The closed pairs in a piece of text, with where each lies:
// [{ start, end, raw }] where text.slice(start, end) === raw is "$...$" or "$$...$$". An escaped \$ is
// a dollar sign, an unmatched $ is text, and an empty pair is left alone.
export function mathSpans(text) {
  const s = String(text ?? "");
  const out = [];
  let i = 0;
  while (i < s.length) {
    if (s[i] === "\\") { i += 2; continue; }
    if (s[i] === "$") {
      const open = s[i + 1] === "$" ? 2 : 1;
      let j = i + open;
      let close = -1;
      while (j < s.length) {
        if (s[j] === "\\") { j += 2; continue; }
        if (open === 2 ? s[j] === "$" && s[j + 1] === "$" : s[j] === "$") { close = j; break; }
        j++;
      }
      if (close < 0) { i += open; continue; } // no closing pair: the dollar signs are text
      if (s.slice(i + open, close).trim()) out.push({ start: i, end: close + open, raw: s.slice(i, close + open) });
      i = close + open;
      continue;
    }
    i++;
  }
  return out;
}

// A line made safe to send: the box typesets any pair of dollar signs with something between them, but the
// chat (math.js) only takes a pair with no space inside its dollar signs, and a closing $ followed by a
// digit or another $ is not one. So spaces inside are trimmed, and a space goes after a formula that a
// digit or another $ would run into ("$a$$b$" -> "$a$ $b$"). The box itself is not changed.
export function tidyMaths(line) {
  const s = String(line ?? "");
  let out = "";
  let done = 0;
  for (const m of mathSpans(s)) {
    out += s.slice(done, m.start);
    let raw = m.raw;
    if (!raw.startsWith("$$")) {
      const front = raw.slice(1, -1).replace(/^\s+/, "");
      const back = front.replace(/\s+$/, "");
      // A backslash before the trimmed space escapes it ("\ "), so that space stays.
      const odd = /\\*$/.exec(back)[0].length % 2 === 1;
      raw = "$" + (odd && back !== front ? back + " " : back) + "$";
    }
    out += raw;
    done = m.end;
    if (/[\d$]/.test(s[done] || "")) out += " ";
  }
  return out + s.slice(done);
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
// Reads the caret's line up to pos, the way mathSpans does: { open, at }. open is 0 outside maths, 1 inside
// $...$ and 2 inside $$...$$ (a pair still open counts); at is where reading stopped (past pos when a
// backslash at pos - 1 escapes the character after the caret). Only characters before pos are used to tell
// $$ from $, so a freshly opened pair with the caret between its two dollar signs is an inline pair.
function scan(text, pos) {
  let open = 0;
  let i = lineBounds(text, pos)[0];
  while (i < pos) {
    const c = text[i];
    if (c === "\\") { i += 2; continue; }
    if (c === "$") {
      const double = text[i + 1] === "$" && i + 1 < pos;
      if (!open) { open = double ? 2 : 1; i += double ? 2 : 1; continue; }
      if (open === 1) { open = 0; i++; continue; }
      if (double) { open = 0; i += 2; continue; }
    }
    i++;
  }
  return { open, at: i };
}
// Whether a caret at pos is inside $...$ or $$...$$ (a pair not yet closed counts).
export const inMaths = (text, pos) => scan(text, pos).open > 0;
// Where the maths the caret is in ends: { end (where its closing $ or $$ starts, or the end of the line when
// it is not closed), len (of that closing, 0 if none), closed }, or null outside maths.
function mathEnd(text, pos) {
  const { open, at } = scan(text, pos);
  if (!open) return null;
  const lineEnd = lineBounds(text, pos)[1];
  if (open === 2 && text[at - 1] === "$" && text[at] === "$" && text[at - 2] !== "\\") return { end: at - 1, len: 2, closed: true }; // between the two
  for (let j = at; j < lineEnd; j++) {
    if (text[j] === "\\") { j++; continue; }
    if (text[j] === "$" && (open === 1 || text[j + 1] === "$")) return { end: j, len: open, closed: true };
  }
  return { end: lineEnd, len: 0, closed: false };
}
// How long the closing $ (1) or $$ (2) just before pos is; 0 when what is before pos does not close maths.
function closerBefore(text, pos) {
  if (text[pos - 1] !== "$" || !inMaths(text, pos - 1) || inMaths(text, pos)) return 0;
  return text[pos - 2] === "$" && inMaths(text, pos - 2) ? 2 : 1;
}
// Whether the character just before pos is the dollar sign that closes some maths.
export const afterMaths = (text, pos) => closerBefore(text, pos) > 0;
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
// After the next empty pair of braces (the next place to fill) in the maths the caret is in, or on the
// same line when it is not in maths; -1 if none.
export function nextSlot(text, from) {
  const end = mathEnd(text, from)?.end ?? lineBounds(text, from)[1];
  const i = text.indexOf("{}", from);
  return i >= 0 && i < end ? i + 1 : -1;
}

// ---- edits on the box's text (composer.js): each takes the whole text and the selection a..b and
// returns { text, caret } ----
const splice = (t, a, b, s) => t.slice(0, a) + s + t.slice(b);
// Whether a selection can go inside a pair of dollar signs.
export const fitsPair = (t, a, b) => {
  const picked = t.slice(a, b);
  return !inMaths(t, a) && !picked.includes("\n") && !dollars(picked, 0, picked.length);
};
// A $ typed: selected text goes inside a pair (when it is on one line, outside maths, and holds no $
// of its own; any other selection is replaced, as typing over it would); \$ is a dollar sign; inside
// maths it steps over the closing $ (or adds one); elsewhere it opens a pair with the caret between.
export function dollarEdit(t, a, b = a) {
  if (a !== b) {
    if (fitsPair(t, a, b)) return { text: t.slice(0, a) + "$" + t.slice(a, b) + "$" + t.slice(b), caret: b + 2 };
    return dollarEdit(splice(t, a, b, ""), a);
  }
  if (t[a - 1] === "\\") return { text: splice(t, a, a, "$"), caret: a + 1 };
  if (inMaths(t, a)) {
    if (t[a] !== "$") return { text: splice(t, a, a, "$"), caret: a + 1 };
    const m = mathEnd(t, a);
    return { text: t, caret: m.end === a ? a + m.len : a + 1 }; // over both of a closing $$
  }
  return { text: splice(t, a, a, "$$"), caret: a + 1 };
}
// A key from the maths keypad. Outside maths it goes in a pair of its own; just after a finished
// formula it goes inside that one, so that several keys build one formula.
export function keyEdit(t, a, b, snippet) {
  let selected = t.slice(a, b);
  // A key that takes the selection in: one whole formula goes in without its dollar signs; a selection of
  // several lines, or of words and formulas, cannot go in, and the key goes after it.
  if (/#[0@]/.test(snippet) && (selected.includes("\n") || dollars(selected, 0, selected.length))) {
    const [m] = mathSpans(selected);
    if (inMaths(t, a) || m?.raw !== selected) return keyEdit(t, b, b, snippet);
    const n = selected.startsWith("$$") ? 2 : 1;
    a += n;
    b -= n;
    selected = t.slice(a, b);
  }
  const { text, slot } = expandSnippet(snippet, selected);
  const inside = slot < 0 ? text.length : slot;
  const closer = selected ? 0 : closerBefore(t, a);
  if (closer) return { text: splice(t, a - closer, a - closer, text), caret: a - closer + inside };
  if (inMaths(t, a)) return { text: splice(t, a, b, text), caret: a + inside };
  return { text: splice(t, a, b, "$" + text + "$"), caret: a + (slot < 0 ? text.length + 2 : slot + 1) };
}
// Backspace between an empty pair takes both away.
export function emptyPairEdit(t, a) {
  if (t.slice(a - 2, a + 2) === "$$$$" && scan(t, a).open === 2) return { text: splice(t, a - 2, a + 2, ""), caret: a - 2 };
  if (t[a - 1] === "$" && t[a] === "$" && inMaths(t, a)) return { text: splice(t, a - 1, a + 1, ""), caret: a - 1 };
  return null;
}
// Tab inside maths: on to the next empty {}.
export function tabEdit(t, a) {
  if (!inMaths(t, a)) return null;
  const next = nextSlot(t, a);
  return next >= 0 ? { text: t, caret: next } : null;
}
// The Text button: out of the maths the caret is in, past its closing $ or $$ (added if missing).
export function leaveMaths(t, a) {
  const m = mathEnd(t, a);
  if (!m) return null;
  if (m.closed) return { text: t, caret: m.end + m.len };
  const close = scan(t, a).open === 2 ? "$$" : "$";
  return { text: splice(t, m.end, m.end, close), caret: m.end + close.length };
}

// Inside maths, a word that is a LaTeX command becomes that command as soon as it is typed whole:
// pi -> \pi, cdot -> \cdot. Only a whole run of letters counts (so "xpi" is left alone).
// A slash added this way is taken back when the word turns out to be longer ("pivot": \pi, then
// \piv, which is no command, so piv), and put back if the extra letters are deleted again.
const COMMANDS = new Set((
  "alpha beta gamma delta epsilon zeta eta theta iota kappa lambda mu nu xi pi rho sigma tau upsilon phi chi psi omega " +
  "Gamma Delta Theta Lambda Xi Pi Sigma Phi Psi Omega varepsilon varphi " +
  "sin cos tan sec csc cot arcsin arccos arctan sinh cosh tanh log ln lg exp lim liminf limsup min max inf sup arg det gcd deg dim ker " +
  "cdot times div pm mp leq geq neq approx equiv sim propto infty partial nabla " +
  "sqrt sum prod int oint in notin subset subseteq supset supseteq cup cap emptyset setminus " +
  "forall exists neg land lor implies iff to mapsto ldots cdots"
).split(" "));
const LIST = [...COMMANDS];
const letter = (c) => /[A-Za-z]/.test(c || "");
// Whether the caret is inside the braces of \text{...} (or \mathrm, \operatorname...), where words are
// words and not commands. Groups are followed to the caret; a $ ends the maths, so it ends them too.
const WORDS = new Set("text textbf textit textrm textsf texttt textnormal mbox hbox mathrm mathbf mathit mathsf mathtt operatorname".split(" "));
function inWords(t, caret) {
  const stack = [];
  let i = lineBounds(t, caret)[0];
  while (i < caret) {
    const c = t[i];
    if (c === "\\") {
      const name = /^[A-Za-z]+/.exec(t.slice(i + 1, caret))?.[0];
      if (!name) { i += 2; continue; }
      i += 1 + name.length;
      let j = i;
      while (t[j] === " ") j++;
      if (t[j] === "{" && j < caret) { stack.push(WORDS.has(name)); i = j + 1; }
      continue;
    }
    if (c === "{") stack.push(false);
    else if (c === "}") stack.pop();
    else if (c === "$") stack.length = 0;
    i++;
  }
  return stack.includes(true);
}
// After a letter was typed (kind "insert") or something deleted ("delete") with the caret at the end of
// a word: { text, caret, auto } when the text changes, { auto } when only what is remembered does, or
// null. auto is the last word given a slash: { at (where its letters start), word, stripped }.
export function autoStep(t, caret, auto, kind) {
  if (!inMaths(t, caret) || letter(t[caret]) || inWords(t, caret)) return null;
  let s = caret;
  while (s > 0 && letter(t[s - 1])) s--;
  const run = t.slice(s, caret);
  if (!run) return null;
  const slashed = t[s - 1] === "\\";
  if (!slashed) {
    // A plain word that is a command: slash it (when typed, or when the extra letters of a stripped word go).
    if (!COMMANDS.has(run)) return null;
    if (kind === "delete" && !(auto?.stripped && auto.word === run && auto.at === s)) return null;
    return { text: t.slice(0, s) + "\\" + t.slice(s), caret: caret + 1, auto: { at: s + 1, word: run, stripped: false } };
  }
  if (!auto || auto.at !== s || auto.stripped) return null;
  if (kind === "delete") {
    // Letters taken off a slashed word: still a command, the slash stays; no longer one, it goes too.
    if (COMMANDS.has(run)) return { auto: { at: s, word: run, stripped: false } };
    if (!auto.word.startsWith(run)) return null;
    return { text: t.slice(0, s - 1) + t.slice(s), caret: caret - 1, auto: { at: s - 1, word: auto.word, stripped: true } };
  }
  if (kind !== "insert") return null;
  if (COMMANDS.has(run) || LIST.some((c) => c.startsWith(run))) return { auto: { at: s, word: run, stripped: false } };
  if (!auto.word || run.slice(0, -1) !== auto.word) return null;
  return { text: t.slice(0, s - 1) + t.slice(s), caret: caret - 1, auto: { at: s - 1, word: auto.word, stripped: true } };
}

// ---- what of a line to show typeset (composer.js) ----
// Inside a formula being typed, the finished pieces before the caret are shown typeset and only the
// piece being typed stays source. A piece is finished after a space, one of + - = < > , or a bracket
// that closes. content: the formula's source; caret: where the caret is in it; ok(source): whether it
// can be typeset. Returns where the typeset part ends (0 for none).
export function headEnd(content, caret, ok) {
  const cuts = [];
  let depth = 0;
  for (let i = 0; i < caret; i++) {
    const c = content[i];
    if (c === "\\") { i++; continue; }
    if ("([{".includes(c)) depth++;
    else if (")]}".includes(c)) { depth = Math.max(0, depth - 1); if (!depth) cuts.push(i + 1); }
    else if (!depth && (c === " " || "+-=<>,".includes(c))) cuts.push(i + 1);
  }
  // A command that cannot grow into another (\pi, \theta, not \sin, which may become \sinh) is finished.
  const word = /\\([A-Za-z]+)$/.exec(content.slice(0, caret));
  if (word && !letter(content[caret]) && COMMANDS.has(word[1]) && !LIST.some((c) => c !== word[1] && c.startsWith(word[1]))) cuts.push(caret);
  for (let k = cuts.length - 1; k >= 0; k--) {
    const head = content.slice(0, cuts[k]);
    if (head.trim() && ok(head)) return cuts[k];
  }
  return 0;
}
// The pieces of a line to show typeset: [{ start, end, raw, math, partial }]. A closed formula the caret
// is outside of is shown whole; one it is inside, as far as its finished pieces go (partial: the span
// holds the opening $ and the finished pieces, and the rest stays text).
export function renderPlan(text, caret, ok) {
  const out = [];
  for (const s of mathSpans(text)) {
    const open = text.startsWith("$$", s.start) ? 2 : 1;
    const inner = text.slice(s.start + open, s.end - open);
    if (!(caret > s.start && caret < s.end)) {
      if (ok(inner)) out.push({ start: s.start, end: s.end, raw: s.raw, math: inner, partial: false });
      continue;
    }
    const h = headEnd(inner, Math.min(Math.max(caret - s.start - open, 0), inner.length), ok);
    if (h <= 0) continue;
    out.push({ start: s.start, end: s.start + open + h, raw: text.slice(s.start, s.start + open + h), math: inner.slice(0, h), partial: true });
    // Once typeset pieces start, the closing $ is shown as a marker, not as a stray $ of text.
    out.push({ start: s.end - open, end: s.end, raw: text.slice(s.end - open, s.end), math: "", partial: false, close: true });
  }
  return out;
}
