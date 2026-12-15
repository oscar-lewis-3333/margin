// Builds what is sent to the model for one explanation.

export const MODES = [
  { id: "intuition", label: "Intuition" },
  { id: "define", label: "Define the terms" },
  { id: "why", label: "Why is this step true" },
  { id: "python", label: "Test it in Python" },
  { id: "latex", label: "Convert to LaTeX" },
];
// Languages for "Test it in ...". libraries: what the program may use.
// fence: the code block's tag. lines: the most the program may run to.
export const CODE_LANGUAGES = [
  { id: "python", label: "Python", fence: "python", lines: 25, libraries: "Use only the standard library and NumPy." },
  { id: "matlab", label: "MATLAB", fence: "matlab", lines: 25, libraries: "Use only base MATLAB, no toolboxes, so it also runs in GNU Octave." },
  { id: "julia", label: "Julia", fence: "julia", lines: 25, libraries: "Use only Base and the standard libraries (LinearAlgebra, Statistics, Random)." },
  { id: "r", label: "R", fence: "r", lines: 25, libraries: "Use only base R, no packages." },
  { id: "wolfram", label: "Wolfram Language (Mathematica)", fence: "mathematica", lines: 20, libraries: "Use only built-in functions." },
  { id: "cpp", label: "C++", fence: "cpp", lines: 40, libraries: "Use only the C++17 standard library, in one file with a main function." },
  { id: "java", label: "Java", fence: "java", lines: 40, libraries: "Use only the Java standard library, in one file with a class Main and a main method." },
];
export const codeLanguage = (id) => CODE_LANGUAGES.find((l) => l.id === id) || CODE_LANGUAGES[0];
// The label of the "Test it in ..." kind for a language.
export const codeLabel = (id) => "Test it in " + (codeLanguage(id).id === "wolfram" ? "Mathematica" : codeLanguage(id).label);
// Each code language is a kind of its own, so one note can hold several.
// Python keeps the id "python" that notes were saved with before.
export const codeKind = (lang) => (lang === "python" ? "python" : "code-" + lang);
// The code language of a kind, or null for a kind that is not code.
export function kindLang(mode) {
  const id = mode === "python" ? "python" : mode?.startsWith("code-") ? mode.slice(5) : null;
  return CODE_LANGUAGES.some((l) => l.id === id) ? id : null;
}
// Every kind a note can hold, in the order folds are listed.
export const ALL_KINDS = MODES.flatMap((m) => (m.id === "python"
  ? CODE_LANGUAGES.map((l) => ({ id: codeKind(l.id), label: codeLabel(l.id) }))
  : [m]));
export const kindLabel = (mode) => ALL_KINDS.find((k) => k.id === mode)?.label || mode;

export const DEFAULT_READER = "a university student who has taken first courses in calculus and linear algebra";

const OPENING =
  "You are a patient tutor sitting beside someone who is reading a technical " +
  'text. They have stopped at the lines given below under "Lines". ';

// Shared by every mode: teach the subject, never talk about the writing.
const VOICE =
  '- Begin with the idea itself. Never mention "the passage", "the highlighted ' +
  'text", "the text", "the author", "this section" or that anything was ' +
  "selected. Talk about the subject, not about the writing.\n";
const NOTATION =
  "- Use only notation and concepts already introduced in the document, or " +
  "more elementary ones. Define any other term in a few words.\n" +
  "- Two to four sentences. No preamble, no closing summary.\n" +
  "- When the lines state a specific formula or result, explain that " +
  "specific formula or result, not only the general rule behind it.\n" +
  "- Address every idea the lines contain. If they announce or combine " +
  "several topics, give the crux of each in turn.\n" +
  "- Write one paragraph, with no line breaks.\n";

// The Intuition text is the owner's wording, word for word. The other two
// modes keep its shape: crux first, build outward, same voice.
const TASKS = {
  intuition:
    OPENING + "Teach them the idea in those lines.\n\n" +
    VOICE +
    "- First sentence: the crux, meaning the single idea everything else " +
    "depends on, said plainly.\n" +
    "- Then build from the crux: why it holds or what it achieves, using a " +
    "concrete picture, the simplest case, or an everyday comparison. Each " +
    "sentence should follow from the one before.\n" +
    NOTATION +
    '\nPoor opening: "The highlighted passage explains that convolution ' +
    'produces a continuous function."\n' +
    'Good opening: "Averaging a rough function over a small sliding window ' +
    'irons out its jumps."',
  define:
    OPENING + "Teach them what the terms and symbols in those lines mean.\n\n" +
    VOICE +
    "- First sentence: the crux, meaning the one term or symbol the lines " +
    "hinge on, and what it means, said plainly.\n" +
    "- Then build from the crux: what each other unfamiliar term or symbol " +
    "means, in the order needed to read the lines, each in a few plain words " +
    "with the job it does here.\n" +
    NOTATION +
    '\nPoor opening: "The passage uses the term compact support."\n' +
    'Good opening: "A function has compact support when it is zero everywhere ' +
    'outside some bounded region."',
  why:
    OPENING + "Teach them why the step in those lines is true.\n\n" +
    VOICE +
    "- First sentence: the crux, meaning the single fact or move that makes " +
    "the step work, said plainly.\n" +
    "- Then build from the crux: how the step follows from it. When it rests " +
    "on an earlier definition or numbered result, say what that result " +
    "states, not just its number. Each sentence should follow from the one " +
    "before.\n" +
    NOTATION +
    '\nPoor opening: "This step is true because the author applies Lemma 2."\n' +
    'Good opening: "The limit can move inside the integral because every term ' +
    'stays below one fixed function whose integral is finite."',
};

// "Test it in ...": a program, in the reader's chosen language, that checks
// the claim with concrete numbers. Not prose, so it has its own length and
// format rules instead of NOTATION.
function codeTask(language) {
  const { label, fence, lines, libraries } = codeLanguage(language);
  return (
    OPENING + "Teach them to check the claim in those lines with a short " +
    `${label} program they can run and watch it hold.\n\n` +
    VOICE +
    "- First sentence: the claim being checked, said plainly, and how the " +
    "program checks it (for example: tries many random values and compares " +
    "both sides).\n" +
    `- Then one ${label} program in a single fenced block that starts with ` +
    "```" + fence + " and ends with ```. Test the specific formula or result in the " +
    `lines with concrete numbers, not a general rule. ${libraries} At most ${lines} ` +
    "lines, a few short comments, no functions that are not needed. Compare " +
    "floating-point results with a tolerance. Print what was compared and whether it held.\n" +
    "- Choose the check that fits: random trials for an identity or " +
    "inequality, growing partial sums or shrinking step sizes for a limit or " +
    "series, a small worked example for a construction or algorithm, a search " +
    "for a counterexample when the claim says one cannot exist.\n" +
    "- After the block, one sentence on what the output shows, and that " +
    "passing trials support the claim but do not prove it.\n" +
    "- If nothing in the lines can be checked by computing (prose with no " +
    "claim, or a bare definition), say so in one sentence and check the " +
    "nearest thing that can be, such as a concrete example of the definition. " +
    "If even that makes no sense, give no code.\n" +
    "- Use only notation and concepts already introduced in the document, or " +
    "more elementary ones.\n" +
    '\nPoor opening: "This code tests the highlighted inequality."\n' +
    'Good opening: "The triangle inequality says $|a+b| \\le |a|+|b|$; the ' +
    'program tries thousands of random pairs and looks for one that breaks it."'
  );
}

// The reader's language, when it is not English. Formulas and code are not
// translated; the reader may be reading a paper in another language.
const inLanguage = (language) =>
  `Write the whole reply in ${language}, including the title line if one is ` +
  "asked for, whatever language the lines are in. Keep formulas, LaTeX, code " +
  `and the names of numbered results as they are; comments in code may be in ${language}.`;

// Added for a drawn box: the picture may not be printed text at all. The
// model says what it sees (a diagram) or what it reads (handwriting) before
// explaining, so the reader can tell a misreading from a wrong explanation,
// and it never explains handwriting it has guessed at.
const PICTURE =
  "The lines were marked by drawing a box on the page, and the attached " +
  "image shows that region. First decide what the image holds, then follow " +
  "the matching rule. These rules come before the ones above, including where " +
  "to begin.\n" +
  "- Printed text or formulas: follow the rules above as they are.\n" +
  "- A diagram, plot, graph, sketch, figure or path: first write a short " +
  'paragraph that begins "I can see" and lists what is drawn, tersely: the ' +
  "axes and labels, curves, shapes, arrows, points and marked values. Say " +
  "plainly if any part is too faint, small or unclear to make out, and do " +
  "not fill it in. It is folded away for the reader to check if they wish, " +
  "so keep it to one or two short sentences and put nothing else in it. " +
  "Follow it with a blank line. Then give the explanation as the rules above " +
  "describe, except where to begin: open with whatever is most natural, " +
  "usually what the picture represents or the idea it shows (for example: " +
  "the path described just above, and why it must turn back). Never label " +
  'a sentence ("The crux", "Key idea", "In short"). ' +
  "A sketch almost always illustrates the text around it, " +
  "so work out what it represents from the earlier text, the text after the " +
  "box and the picture of the whole page, whichever are given. If they do " +
  "not make it clear, say what it most likely represents and that this is " +
  "a guess. Never describe how it is drawn in the explanation.\n" +
  '- Handwriting: first write "Reading:" followed by exactly what is ' +
  "written, with formulas in LaTeX, in a paragraph of its own followed by a " +
  "blank line. It is folded away for the reader to check if they wish. Never guess. Write [unreadable] wherever you cannot read a " +
  "word or symbol with confidence, and where something could be read two " +
  'ways, give both, as in "$x_1$ (or $x_l$)". Then explain only what you ' +
  "could read, as the rules above describe. If too little can be read to " +
  "explain it, say so in one sentence, suggest drawing a smaller box around " +
  "fewer lines for a sharper picture, and stop.\n" +
  "- A mix: apply each rule to its own part.\n" +
  "The description or reading does not count towards the length limit.";

// Not an explanation: a transcription to copy, so none of the teaching rules apply.
const LATEX_TASK =
  'Someone reading a technical text wants the lines given below under "Lines" ' +
  "as LaTeX source they can copy into their own document.\n\n" +
  "- Reply with one fenced block that starts with ```latex and ends with ```, " +
  "holding exactly what the lines say, in the same order: prose as plain " +
  "text, inline maths between single dollar signs, displayed maths in " +
  "\\[ \\] or an align* environment when several lines line up.\n" +
  "- Reproduce, do not correct, complete or explain. Keep the document's own " +
  "notation and numbering, as \\tag{3.1} where an equation is numbered.\n" +
  "- No preamble, \\documentclass or \\begin{document}. Use only standard " +
  "LaTeX and the amsmath and amssymb packages.\n" +
  "- The text from the PDF may be garbled. When a picture is attached, " +
  "trust the picture for every symbol.\n" +
  "- Handwriting: never guess. Write \\text{[unreadable]} wherever a word or " +
  "symbol cannot be read with confidence.\n" +
  "- A diagram or plot cannot be converted: convert only its labels and " +
  "formulas, if any.\n" +
  "- After the block, add one plain sentence only if something could not be " +
  "read or converted, saying what. Otherwise write nothing else.";
const LATEX_FORMAT = "Apart from the one fenced code block, reply in plain text with no Markdown.";

// A chat about one explanation. The first user message is the one that
// explanation answered, so only the instruction differs: here the reader's
// question leads, and the length follows what they ask.
const chatTask = (mode) =>
  OPENING + `You have already replied to them ("${kindLabel(mode)}"), and they ` +
  "are now talking with you to understand that reply better. Answer their " +
  "latest message.\n\n" +
  "- Carry on from what you said. When they ask what you meant, unpack your " +
  "own words, picture or example. Do not start the explanation again.\n" +
  "- First sentence: the direct answer to what they asked.\n" +
  "- When they are still lost, find the smallest step they are missing and " +
  "try a simpler case or a different picture, not a rewording.\n" +
  "- When they put the idea in their own words, say whether it is right, and " +
  "if not, exactly where it goes wrong. Never agree with something false. If " +
  "something you said was wrong or misleading, say so and correct it.\n" +
  '- Never mention "the passage", "the highlighted text", "the author" or ' +
  "that anything was selected. Talk about the subject, not about the writing.\n" +
  "- Prefer notation and concepts already introduced in the document, or more " +
  "elementary ones. Define any other term in a few words.\n" +
  "- Keep it conversational and short: usually two to five sentences. Go " +
  "longer only when they ask for steps, a derivation, an example or code, " +
  "and then use short paragraphs.\n" +
  "- Never guess at symbols or words you cannot read in an image. If the " +
  "document does not settle the question, say what you are assuming.\n" +
  '\nPoor reply to "what do you mean by window?": "As explained, averaging ' +
  'over a small window makes a function smoother."\n' +
  'Good reply: "The window is just the stretch of inputs you average over: ' +
  'at $x=3$ with width $1$, every value between $2.5$ and $3.5$."';
const CHAT_FORMAT =
  "Write maths in LaTeX: inline maths between single dollar signs, displayed " +
  "maths between double dollar signs. Put any code, or LaTeX source they ask " +
  "for, in a fenced block that names its language. Otherwise reply in plain " +
  "text with no Markdown.";

const CHAT_CHARS = 24000; // most of a conversation sent with a follow-up
const CHAT_CHARS_LEAST = 1500;
// Models given little room for earlier text (Groq's free plan) get little for the chat too.
export const chatBudget = (contextChars = Infinity) =>
  Math.max(CHAT_CHARS_LEAST, Math.min(CHAT_CHARS, Math.floor(contextChars * 0.75)));

// Both ends of a message too long to send: replies often end on the point asked about.
function clip(text, max) {
  if (text.length <= max) return text;
  const half = Math.floor((max - 3) / 2);
  return text.slice(0, half) + " … " + text.slice(text.length - half);
}

// The messages after the first request: the explanation, as many of the latest
// exchanges as fit in budget, then the new question (which is never cut).
// The explanation and the latest exchange always go, shortened if need be.
// chat: [{ question, answer }]. Returns { turns, trimmed }.
export function chatTurns({ explanation, chat, question, budget }) {
  const share = Math.floor(budget / 3);
  const size = (pair) => pair.question.length + pair.answer.length;
  const total = chat.reduce((sum, pair) => sum + size(pair), 0);
  const first = clip(explanation, budget - Math.min(total, 2 * share));
  let trimmed = first !== explanation;
  let left = budget - first.length;
  const kept = [];
  for (let i = chat.length - 1; i >= 0; i--) {
    let pair = chat[i];
    if (size(pair) > left) {
      trimmed = true;
      if (kept.length) break;
      pair = { question: clip(pair.question, share), answer: clip(pair.answer, share) };
    }
    kept.unshift(pair);
    left -= size(pair);
  }
  const turns = [{ role: "assistant", text: first }];
  for (const pair of kept) turns.push({ role: "user", text: pair.question }, { role: "assistant", text: pair.answer });
  const gap = kept.length < chat.length ? "(Some older messages in this conversation are left out.)\n\n" : "";
  turns.push({ role: "user", text: gap + question });
  return { turns, trimmed };
}

// Asked for once per note (with its first answer): a name for the list of notes.
const TITLE =
  'Before everything else, write one line that starts "Title: " followed by ' +
  "a name of three to six words for the idea in the lines, like a heading " +
  "in a list of notes (for example: Title: Convolution smooths rough functions). " +
  "Then a blank line, then the reply as described above.";

// The reply with its title line taken off. expected: a title was asked for.
// While the reply is still arriving and the title line is not finished,
// waiting is true and nothing should be shown yet.
export function splitTitle(text, expected) {
  if (!expected) return { title: "", body: text, waiting: false };
  const lead = text.trimStart();
  const line = lead.match(/^[*#\s]*title:\**[ \t]*(.*?)[ \t]*\n/i);
  if (line) {
    const title = line[1].replace(/^["“*]+|["”*.]+$/g, "").trim().slice(0, 80);
    return { title, body: lead.slice(line[0].length).trimStart(), waiting: false };
  }
  // No finished title line yet: wait while what has arrived could still become one.
  const start = lead.replace(/^[*#\s]+/, "").toLowerCase();
  const couldBe = start.startsWith("title:") || "title:".startsWith(start);
  if (couldBe && lead.length < 120) return { title: "", body: "", waiting: true };
  return { title: "", body: text, waiting: false };
}

// A name on its own, for a note that has an answer but no name (saved before
// notes had names, or the model left out the title line). Small and cheap:
// the lines and the first answer, no picture, no document.
export function nameRequest(lines, answer, language = "") {
  const system =
    "Give a name of three to six words for the idea below, like a heading in " +
    "a list of study notes (for example: Convolution smooths rough functions). " +
    "Reply with the name only: no quotation marks, no full stop, nothing else." +
    (language.trim() && !/^english$/i.test(language.trim()) ? ` Write it in ${language.trim()}.` : "");
  const user =
    (lines.trim() ? "Lines:\n<lines>\n" + lines.trim() + "\n</lines>\n\n" : "") +
    "Explanation of them:\n<explanation>\n" + answer.slice(0, 3000) + "\n</explanation>";
  return { system, user };
}
// The name from a nameRequest reply (or "" if there is none).
export function cleanName(text) {
  const line = String(text || "").trim().split("\n")[0];
  return line.replace(/^[*#\s]*(title|name):\**\s*/i, "").replace(/^["“*]+|["”*.]+$/g, "").trim().slice(0, 80);
}

// Only fixes the output format so the reply can be displayed.
const FORMAT =
  "Write maths in LaTeX. Put inline maths between single dollar signs and " +
  "displayed maths between double dollar signs. Otherwise reply in plain text " +
  "with no Markdown.";
const CODE_FORMAT =
  "Outside the code block, write maths in LaTeX: inline maths between single " +
  "dollar signs, displayed maths between double dollar signs. Never put LaTeX " +
  "inside the code. Apart from the one fenced code block, reply in plain text " +
  "with no Markdown.";

// lines: the text being explained ("" when only an image is available).
// pieces: document text before the lines, cut at page breaks.
// cited: [{ label, page, text }].
// boxed: the lines come from a box drawn on the page and the image is sent.
// after: text just below a drawn box on its page.
// hasPageImage: a second picture, of the whole page with the box outlined, is sent.
// title: ask for a name for the note on the first line (see splitTitle).
// unhelpful: an earlier reply the reader asked to try again (it is shown to
// the model so the new one is not just a rewording).
// language: the language to write in ("" or English: no instruction).
// chat: the instruction for follow-up questions about that kind's answer.
// Returns { system, user, parts, stable }. parts joined together are exactly
// `user`; the first `stable` of them are whole earlier pages, which stay the
// same from one highlight to the next, so they come first and a provider
// that caches can reuse them.
export function buildRequest({ mode, reader, lines, pieces = [], cited, hasImage, boxed = false, after = "", hasPageImage = false, title = false, unhelpful = "", language = "", chat = false }) {
  const picture = boxed && hasImage;
  const code = kindLang(mode); // "Test it in ..." kinds name their language
  const system = (mode === "latex" && !chat
    ? LATEX_TASK + "\n\n" + LATEX_FORMAT
    : (chat ? chatTask(mode) : code ? codeTask(code) : TASKS[mode] || TASKS.intuition) +
      (picture && !chat ? "\n\n" + PICTURE : "") +
      `\n\nThe reader is ${(reader || DEFAULT_READER).trim()}. Pitch the explanation at that level.` +
      "\n\n" + (chat ? CHAT_FORMAT : code ? CODE_FORMAT : FORMAT) +
      (language.trim() && !/^english$/i.test(language.trim()) ? "\n\n" + inLanguage(language.trim()) : "")) +
    (title ? "\n\n" + TITLE : "");

  const parts = [];
  let user = "";
  if (pieces.join("")) {
    const head =
      "Earlier in the document (text extracted from a PDF, so symbols and " +
      "formulas may be garbled):\n<earlier>\n";
    pieces.slice(0, -1).forEach((piece, i) => parts.push((i === 0 ? head : "") + piece));
    user += (pieces.length === 1 ? head : "") + pieces[pieces.length - 1] + "\n</earlier>\n\n";
  }
  if (cited?.length) {
    user +=
      "Numbered results that the lines refer to, as stated in the document:\n<results>\n" +
      cited.map((c) => `${c.label} (page ${c.page}): ${c.text}`).join("\n\n") +
      "\n</results>\n\n";
  }
  const text = lines.trim();
  if (picture) {
    // Text under a box is often a scan's guesswork, or missing for a figure.
    user += text
      ? "Lines (shown in the attached image; any text the PDF holds for this " +
        "region is below, but it may be garbled or incomplete, so trust the " +
        "image):\n<lines>\n" + text + "\n</lines>"
      : "Lines: shown in the attached image.";
    if (hasPageImage) {
      user += "\n\nThe second attached image is the whole page, with the box " +
        "outlined in red, to show what surrounds it.";
    }
  } else if (text && hasImage) {
    user +=
      "Lines (the attached image shows the same lines as printed; trust the " +
      "image for symbols and formulas):\n<lines>\n" + text + "\n</lines>";
  } else if (text) {
    user += "Lines:\n<lines>\n" + text + "\n</lines>";
  } else {
    user += "Lines: shown in the attached image.";
  }
  if (after.trim()) {
    user += "\n\nText just after the box on the same page:\n<after>\n" + after.trim() + "\n</after>";
  }
  if (unhelpful.trim()) {
    user +=
      "\n\nThe reader was not satisfied with this earlier reply to the same lines:\n" +
      "<earlier-reply>\n" + unhelpful.trim() + "\n</earlier-reply>\n" +
      "Write a better one. For an explanation, take a different approach: another " +
      "starting point, picture or example, not a rewording. For code or a conversion, " +
      "check it carefully and correct any mistakes. Follow all the rules above.";
  }
  const stable = parts.length;
  parts.push(user);
  return { system, user: parts.join(""), parts, stable };
}
